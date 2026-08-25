<?php require_once "includes/header.php"; ?>  
    
<div class="main">

    <div class="container">


      <div class="row">
      	
      	<div class="col-md-12">
      		
      		<div class="widget stacked">
	<?php if($_GET['msg'] == 'exist') { ?>
				 <div class="alert alert-warning">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Sorry, Username Already Existed.
				</div>
				<?php } ?>
				<?php if($_GET['msg'] == 'update') { ?>
				 <div class="alert alert-success">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Updated Successfully..!
				</div>
				<?php } ?>	
				<?php if($_GET['msg'] == 'add') { ?>
				 <div class="alert alert-success">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Added Successfully..!
				</div>
				<?php } ?>
      			<div class="widget-header">
					
					<h3>Bulk Upload</h3>
                   
				</div> <!-- /widget-header -->
				
				<div class="widget-content">
                 <form method="post" id="form" class="form-horizontal col-md-6" enctype="multipart/form-data">
							

						
						<fieldset>
						    <div class="form-group">
						      <label for="name" class="col-lg-4">Upload CSV File</label>

								<div class="col-lg-8">
						 <input type="file" name="file_name" id="file_name" class="form-control"   >
						 <br />
						 <a href="sample.csv">Click Here To Download Sample CSV File</a>
								</div>
						    </div>

				          
						    <div class="form-group">
						    	<div class="col-lg-4"></div>

						    	<div class="col-lg-8">
						      <button name="submit" type="submit" class="btn btn-success"> Update</button>
						  </div>
						    </div>
						  </fieldset>
						</form>

				</div> <!-- /widget-content -->
					
			</div> <!-- /widget -->					
			
	    </div> <!-- /col-md-12 -->     	
      	
      	
      </div> <!-- /row -->




    </div> <!-- /container -->
    
</div> <!-- /main -->
    

<?php 
/*ini_set('error_reporting', E_ERROR);
register_shutdown_function("fatal_handler");
function fatal_handler() {
$error = error_get_last();
echo("<pre>");
print_r($error);
}*/
require_once "includes/footer.php"; ?>
<?php
   if(isset($_POST['submit']))
   { 
  
   if($_FILES["file_name"]["name"] != ""){ 
		             //$file = "uploads/books.csv";
		             //unlink($file);
					
					 $oname=$_FILES["file_name"]["name"];
					
					$tn = $_FILES["file_name"]["tmp_name"];
					$path = "uploads/".$oname;
					 move_uploaded_file($tn,$path);
					 //upload_file($oname);
					  $file = "uploads/".$oname;

					  $handle = fopen("uploads/".$oname, "r");

if ($handle) { 
 $array = explode("\n", fread($handle, filesize("uploads/".$oname))); 
}   $total_array = count($array);
$i=1;
$data = explode(",", $array[$i]);


while($i < $total_array-1) {
$data = explode(",", $array[$i]);
 if($data[0] != '') {

  $str_date = strtotime($data[0]);
  
  $sql = $con->query("INSERT INTO `tracking` (`date`, `str_date`, `awb_no`, `customer_name`, `destination`, `dox`, `vendor`, `weight`, `delivery_status`, `received_name`, `delivery_date_time`, `payment`, `fwd_no`) VALUES ('$data[0]', '$str_date', '$data[1]', '$data[2]', '$data[3]', '$data[4]', '$data[5]', '$data[6]', '$data[7]', '$data[8]', '$data[9]', '$data[10]', '$data[11]')");

  //$result = $con->query($sql);  

  $i++;
}
}

		             unlink($file);
					
					 echo "<script>document.location.href='tracking.php?msg=add'</script>";
					
					
	       }
   }
   ?>

 <?php 
/*function upload_file($oname)
{
 $handle = fopen("uploads/".$oname, "r");

if ($handle) { 
 $array = explode("\n", fread($handle, filesize("uploads/".$oname))); 
}   $total_array = count($array);
$i=1;
$data = explode(",", $array[$i]);


while($i < $total_array-1) {
$data = explode(",", $array[$i]);
 if($data[0] != '') {

  $str_date = strtotime($data[0]);
  
  $sql = $con->query("INSERT INTO `tracking` (`date`, `str_date`, `awb_no`, `customer_name`, `destination`, `dox`, `vendor`, `weight`, `delivery_status`) VALUES ('$data[0]', '$str_date', '$data[1]', '$data[2]', '$data[3]', '$data[4]', '$data[5]', '$data[6]', '$data[7]')");

  //$result = $con->query($sql);  

  $i++;
}
}


}*/
?>