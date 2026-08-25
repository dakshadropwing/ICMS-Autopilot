<?php require_once "includes/header.php";

?>  
    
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
      			<div class="widget-header">
					
					<h3>Database Backup</h3>
				</div> <!-- /widget-header -->
				
				<div class="widget-content">



					    
 <form name="backup" id="backup" method="post" action="<?php $_SERVER['PHP_SELF'] ?>">
              <table align="center" border="0" cellpadding="0" cellspacing="5" width="100%" class="nostyle">
                  <tbody>
                    <tr>
                      <td class="narmal" align="right" valign="middle">Export Data Base</td>
                      <td class="narmal" align="center" valign="middle">:</td>
                      <td class="narmal" align="left" valign="top"><input name="submit" value="Export Database" type="submit" /></td>
                    </tr>
                  </tbody>
                </table>
			  </form>	
			  <br />
			<?php
			if($_GET['msg'] == 'show')
			{
			?>
			<h4 align="center">You have successfully exported. <a href="download.php">Click Here To Download</a></h4>
			<?php } ?>  
					
				</div> <!-- /widget-content -->
					
			</div> <!-- /widget -->					
			
	    </div> <!-- /col-md-12 -->     	
      	
      	
      </div> <!-- /row -->




    </div> <!-- /container -->
    
</div> <!-- /main -->
    

<?php require_once "includes/footer.php"; ?>


<?php
if(isset($_POST['submit'])) {
 $output = "-- PHP MySQL Dump\n--\n";
    $output .= "-- Host: $dbhost\n";
    $output .= "-- Generated: " . date("r", time()) . "\n";
    $output .= "-- PHP Version: " . phpversion() . "\n\n";
    $output .= "SET SQL_MODE=\"NO_AUTO_VALUE_ON_ZERO\";\n\n";
    $output .= "--\n-- Database: `$dbname`\n--\n";
    // get all table names in db and stuff them into an array
    $tables = array();
    $stmt = $con->query("SHOW TABLES");
    while($row = $stmt->fetch(PDO::FETCH_NUM)){
        $tables[] = $row[0];
    }
    // process each table in the db
    foreach($tables as $table){
        $fields = "";
        $sep2 = "";
        $output .= "\n-- " . str_repeat("-", 60) . "\n\n";
        $output .= "--\n-- Table structure for table `$table`\n--\n\n";
        // get table create info
        $stmt = $con->query("SHOW CREATE TABLE $table");
        $row = $stmt->fetch(PDO::FETCH_NUM);
        $output.= $row[1].";\n\n";
        // get table data
        $output .= "--\n-- Dumping data for table `$table`\n--\n\n";
        $stmt = $con->query("SELECT * FROM $table");
        while($row = $stmt->fetch(PDO::FETCH_OBJ)){
            // runs once per table - create the INSERT INTO clause
            if($fields == ""){
                $fields = "INSERT INTO `$table` (";
                $sep = "";
                // grab each field name
                foreach($row as $col => $val){
                    $fields .= $sep . "`$col`";
                    $sep = ", ";
                }
                $fields .= ") VALUES";
                $output .= $fields . "\n";
            }
            // grab table data
            $sep = "";
            $output .= $sep2 . "(";
            foreach($row as $col => $val){
                // add slashes to field content
                $val = addslashes($val);
                // replace stuff that needs replacing
                $search = array("\'", "\n", "\r");
                $replace = array("''", "\\n", "\\r");
                $val = str_replace($search, $replace, $val);
                $output .= $sep . "'$val'";
                $sep = ", ";
            }
            // terminate row data
            $output .= ")";
            $sep2 = ",\n";
        }
        // terminate insert data
        $output .= ";\n";
    }   
    //save file
$handle = fopen('db/backup.sql','w+');
fwrite($handle,$output);
fclose($handle);
    echo "<script>document.location.href='backup.php?msg=show'</script>";
}
?>
