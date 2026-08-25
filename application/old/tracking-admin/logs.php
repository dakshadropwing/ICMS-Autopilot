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
					
					<h3>Log History</h3>
                  
				</div> <!-- /widget-header -->
				
				<div class="widget-content">
                 <div class="table-responsive">
                 	<?php if(!isset($_GET['page'])){
	$page = 1;
	} else {
	$page = $_GET['page'];
	}
	$limit=20;
	$limitvalue = ($page - 1) * $limit;
	$limitvalue1 = $limitvalue+10;
	$path = "logs.php";
	$condition ="";
	$tab = "";
	
	 $i = (($page-1)*20)+1;
		  $query = $con->query("select * from `alogs`");
		  
		  $tr = $query->rowCount();
		  if($tr > 0) {
	?>
					<table class="table table-bordered table-hover table-striped">
					        <thead>
					          <tr>
					            <th>S.No</th>
					             <th>Admin Name</th> 
      <th>IP</th>
      <th>Date and Time</th>
					          </tr>
					        </thead>
					        <tbody>
					       	<?php
				$query = $con->query("select * from `alogs` order by  `entry_id` desc LIMIT $limitvalue, $limit");
		  while($res = $query->fetch(PDO::FETCH_OBJ)) {
			  $sqls = $con->query("select * from `admin` where `entry_id` = $res->admin_link");
	$ress = $sqls->fetch(PDO::FETCH_OBJ);
				?>
					          <tr>
					            <td><?php echo $i; ?></td>
					              <td><?php echo $ress->username; ?></td> 
      <td><?php echo $res->ip; ?></td>
      <td><?php echo $res->time; ?></td>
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
