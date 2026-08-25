<?php require_once "includes/header.php"; ?>  
    
<div class="main">

    <div class="container">


      <div class="row">
      	
      	<div class="col-md-12">
      		
      		<div class="widget stacked">
	
      			<div class="widget-header">
					
					<h3>Add/Update Status</h3>
                    <a href="status.php"><button style="float:right; margin:2px;" class="btn btn-success "><< Back</button></a>
				</div> <!-- /widget-header -->
				
				<div class="widget-content">
                 <form method="post" id="form" class="form-horizontal col-md-4" enctype="multipart/form-data">
								<?php if(isset($_GET['id'])) { $id = $_GET['id']; 
								$sql = $con->query("select * from `status` where `entry_id` = $id");
								
								$res = $sql->fetch(PDO::FETCH_OBJ);
								?>
								<input type="hidden" name="act" value="<?php echo $id; ?>" />
								
								<?php } ?>

						
						<fieldset>
						    <div class="form-group">
						      <label for="name" class="col-lg-4">Status</label>

								<div class="col-lg-8">
						 <input type="text" name="status" id="status" class="form-control" value="<?php echo stripslashes($res->status); ?>"  >
								</div>
						    </div>

						
				          
						    <div class="form-group">
						    	<div class="col-lg-4"></div>

						    	<div class="col-lg-8">
						      <button type="submit" class="btn btn-success"> Add/Update</button>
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
    

<?php require_once "includes/footer.php"; ?>
<?php
if(isset($_POST['status']))
{
foreach ($_POST AS $key => $value) {
 $_POST[$key] = addslashes($value);
}
extract($_POST);



if(isset($_POST['act'])) {
$act = $_POST['act'];


$result = $con->query("UPDATE  `status` SET  `status` =  '$status' WHERE  `entry_id` = $act");
if($result)
{
 echo "<script>document.location.href='status.php?msg=update'</script>";
} 


} else {

 $result = $con->query("INSERT INTO `status` (`status`) VALUES ('$status')");
 if($result)
 {
    echo "<script>document.location.href='status.php?msg=add'</script>";
 }

}
}
?>

<!-- validation init -->
		<script type="text/javascript">
			$(function()
			{
						
				$("#form").validate(
				{
					// Rules for form validation
					rules:
					{
						status:
						{
							required: true
						},
						username:
						{
							required: true
						},
						password:
						{
							required: true
						}
					},
					
					// Messages for form validation
					messages:
					{
						
						status:
						{
							required: 'Please enter status'
						},
						username:
						{
							required: 'Please enter username'
						},
						password:
						{
							required: 'Please enter password'
						}
					},					
					
					// Do not change code below
					errorPlacement: function(error, element)
					{
						error.appendTo(element.parent());
					}
				});
			});			
		</script>
		<!--/ validation init -->