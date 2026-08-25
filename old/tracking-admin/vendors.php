<?php require_once "includes/header.php"; ?>  
    
<div class="main">

    <div class="container">


      <div class="row">
      	
      	<div class="col-md-12">
      		
      		<div class="widget stacked">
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
				<?php if($_GET['msg'] == 'delete') { ?>
				 <div class="alert alert-success">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Deleted Successfully..!
				</div>
				<?php } ?>	
      			<div class="widget-header">
					
					<h3>Manage Vendors</h3>
                    <a href="add-vendor.php"><button style="float:right; margin:2px;" class="btn btn-success ">+Add Vendor</button></a>
				</div> <!-- /widget-header -->
				
				<div class="widget-content">
				<form id="form" class="form-horizontal" method="get" action="">
<div class="col-lg-3">
<strong>Keyword</strong>
   <input  id="appendedInputButton" name="key" class="form-control" placeholder="Search By Keyword" type="text" value="<?php echo $_GET['key']; ?>">
   </div>
   

      


<div class="col-lg-3">

 <button class="btn btn-primary" style="margin-top:+20px;" type="submit">Search</button>
 
      </div> 
       
                                                         
                                                 
         </form>
         <br /><br /><br /><br />
                 <div class="table-responsive">
                 	<?php
$key = $_GET['key'];
                 	 if(!isset($_GET['page'])){
	$page = 1;
	} else {
	$page = $_GET['page'];
	}
	$limit=20;
	$limitvalue = ($page - 1) * $limit;
	$limitvalue1 = $limitvalue+10;
	$path = "vendors.php";
	$condition ="key=$key";
	$tab = "";
	

	if($key != '')
	{
	 $key_qry = " where `name` like '%$key%' ";
	} else {
	 $key_qry = "";
	}
	 $i = (($page-1)*20)+1;
		  $sql5 = $con->query("select * from `vendors` $key_qry");
		 
		  $tr = $sql5->rowCount();
		  if($tr > 0) {
	?>
					<table class="table table-bordered table-hover table-striped">
					        <thead>
					          <tr>
					            <th>S.No</th>
					            <th>Vendor</th>
					           <th>Link</th>
					            <th>Action</th>
					          </tr>
					        </thead>
					        <tbody>
					       	<?php
				$sql = $con->query("select * from `vendors` $key_qry order by  `entry_id` desc LIMIT $limitvalue, $limit");
		 
		  while($res = $sql->fetch(PDO::FETCH_OBJ)) {
				?>
					          <tr>
					            <td><?php echo $i; ?></td>
					            <td><?php echo stripslashes($res->name); ?></td>
					           <td><?php echo stripslashes($res->link); ?></td>
					            <td><a href="add-vendor.php?id=<?php echo $res->entry_id; ?>"><button class="btn btn-success">Edit</button></a>
					<a href="javascript:msgbox(<?php echo $res->entry_id; ?>);"><button class="btn btn-success">Delete</button></a></td>
					          </tr>
					        <?php $i++; } ?>
					        </tbody>
					      </table>
                          
                          <ul class="pagination">
                          <?php echo paginate($page,$path,$tr,$limit,$condition,$tab); ?>
          </ul>
          <?php } ?>
					  </div>

				</div> <!-- /widget-content -->
					
			</div> <!-- /widget -->					
			
	    </div> <!-- /col-md-12 -->     	
      	
      	
      </div> <!-- /row -->




    </div> <!-- /container -->
    
</div> <!-- /main -->
    

<?php require_once "includes/footer.php"; ?>

<script language="javascript">
  function msgbox(id)
  {
    if(confirm("Are you sure want to delete ?")) {
	  document.location.href = 'vendors.php?did='+id;
	}
  }
  </script>
<?php
 if(isset($_GET['did'])) {
  $did = $_GET['did'];
  $result = $con->query("delete from `vendors` where `entry_id` = $did");
  
			if($result)
			{
			  echo "<script>document.location.href='vendors.php?msg=delete'</script>";
			}
 }
?>